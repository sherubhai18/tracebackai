import { useCallback, useState } from 'react';
import { PackageCheck } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState, Modal } from '../../components/ui/Feedback';
import type { RecoveryItem, RecoveryStatus } from '../../types/domain';

export function AdminRecoveriesPage() {
  const [items, setItems] = useState<RecoveryItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<RecoveryItem | null>(null);
  const [nextStatus, setNextStatus] = useState<RecoveryStatus>('arranged');
  const [handoverLocation, setHandoverLocation] = useState('');
  const [handoverNotes, setHandoverNotes] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadRecoveries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `&status=${statusFilter}` : '';
      const res = await apiRequest<RecoveryItem[]>(`/api/v1/admin/recoveries?page=1&limit=50${qs}`);
      setItems(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recoveries.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useAsyncEffect(loadRecoveries);

  async function handleTransition() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/recoveries/${selected.id}/transitions`, {
        method: 'POST',
        body: {
          next_status: nextStatus,
          reason: reason.trim() || `Recovery status updated to ${nextStatus} by administrator.`,
          handover_location: handoverLocation.trim() || undefined,
          handover_notes: handoverNotes.trim() || undefined
        }
      });
      setSelected(null);
      await loadRecoveries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply recovery transition.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalLayout
      portal="admin"
      title="Recovery Management"
      subtitle="Track approved recoveries, coordinate handovers, and record completion."
    >
      <div className="mb-5 inline-flex flex-wrap rounded-xl border border-[#EAE4FA] bg-white p-1">
        {[
          { id: '', label: 'All Recoveries' },
          { id: 'pending', label: 'Pending' },
          { id: 'arranged', label: 'Handover Arranged' },
          { id: 'handed_over', label: 'Handed Over' },
          { id: 'recovered', label: 'Recovered' },
          { id: 'closed', label: 'Closed' }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setStatusFilter(t.id)}
            className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium cursor-pointer ${
              statusFilter === t.id
                ? 'bg-[#6D3BE8] text-white'
                : 'text-[#64748B] hover:text-[#241A3A]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadRecoveries} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading recovery cases..." />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<PackageCheck className="h-6 w-6" />}
          title="No recovery cases found"
          description="Recovery cases are created when an administrator approves a verified ownership claim."
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#EAE4FA] bg-[#F7F5FF]/70 text-xs font-semibold text-[#64748B]">
                <tr>
                  <th scope="col" className="px-4 py-3.5">#</th>
                  <th scope="col" className="px-4 py-3.5">Item</th>
                  <th scope="col" className="px-4 py-3.5">Claimant</th>
                  <th scope="col" className="px-4 py-3.5">Finder</th>
                  <th scope="col" className="px-4 py-3.5">Status</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4FA]">
                {items.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F7F5FF]/35">
                    <td className="px-4 py-3.5 font-mono text-xs text-[#64748B]">
                      RC-{r.id.slice(0, 6).toUpperCase()}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-[#241A3A]">
                      {r.item_name ?? 'Item'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#241A3A]">
                      {r.claimant_name ?? 'Claimant'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#64748B]">
                      {r.finder_name ?? 'Finder'}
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
                          setNextStatus(r.status === 'pending' ? 'arranged' : r.status);
                          setHandoverLocation(r.handover_location ?? '');
                          setHandoverNotes(r.handover_notes ?? '');
                          setReason('');
                        }}
                      >
                        Manage
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Manage Recovery Case"
        subtitle="Apply validated state transitions and record handover details"
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center justify-between rounded-xl bg-[#F7F5FF] p-4">
              <div>
                <p className="text-sm font-semibold text-[#241A3A]">{selected.item_name}</p>
                <p className="text-xs text-[#64748B]">
                  Claimant: {selected.claimant_name} · Finder: {selected.finder_name}
                </p>
              </div>
              <StatusBadge status={selected.status} />
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="recStatus" className="block text-xs font-semibold text-[#241A3A]">
                  Next Status
                </label>
                <select
                  id="recStatus"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as RecoveryStatus)}
                  className="mt-1 h-10 w-full rounded-xl border border-[#EAE4FA] bg-white px-3 text-sm"
                >
                  <option value="arranged">Handover Arranged</option>
                  <option value="handed_over">Handed Over</option>
                  <option value="recovered">Recovered</option>
                  <option value="closed">Closed</option>
                  <option value="disputed">Disputed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label htmlFor="recLoc" className="block text-xs font-semibold text-[#241A3A]">
                  Handover Location
                </label>
                <input
                  id="recLoc"
                  value={handoverLocation}
                  onChange={(e) => setHandoverLocation(e.target.value)}
                  placeholder="Campus Security Desk, Block A"
                  className="mt-1 h-10 w-full rounded-xl border border-[#EAE4FA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="recNotes" className="block text-xs font-semibold text-[#241A3A]">
                  Handover Instructions
                </label>
                <input
                  id="recNotes"
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  placeholder="Bring campus ID when collecting item..."
                  className="mt-1 h-10 w-full rounded-xl border border-[#EAE4FA] px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="recReason" className="block text-xs font-semibold text-[#241A3A]">
                  Audit Reason
                </label>
                <input
                  id="recReason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Handover coordinated with claimant and finder."
                  className="mt-1 h-10 w-full rounded-xl border border-[#EAE4FA] px-3 text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setSelected(null)}>
                Cancel
              </Button>
              <Button loading={saving} onClick={handleTransition}>
                Apply Transition
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
