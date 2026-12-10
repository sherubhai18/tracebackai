import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calendar, CheckCircle2, MapPin, PackageCheck } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card, buttonClasses } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState } from '../../components/ui/Feedback';
import type { RecoveryItem } from '../../types/domain';

const TIMELINE_STEPS = [
  { key: 'pending', label: 'Approved' },
  { key: 'arranged', label: 'Handover Arranged' },
  { key: 'handed_over', label: 'Handed Over' },
  { key: 'recovered', label: 'Recovered' },
  { key: 'closed', label: 'Closed' }
];

function stepIndex(status: string): number {
  const idx = TIMELINE_STEPS.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

export function MyRecoveriesPage() {
  const [recoveries, setRecoveries] = useState<RecoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRecoveries = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<RecoveryItem[]>('/api/v1/recoveries?page=1&limit=30');
      setRecoveries(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load recovery cases.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncEffect(loadRecoveries);

  async function handleConfirmHandover(
    recoveryId: string,
    action: 'mark_handed_over' | 'confirm_received'
  ) {
    setBusyId(recoveryId);
    setError(null);
    try {
      await apiRequest(`/api/v1/recoveries/${recoveryId}/confirm-handover`, {
        method: 'POST',
        idempotencyKey: `handover-${recoveryId}-${action}`,
        body: {
          action,
          reason:
            action === 'mark_handed_over'
              ? 'Finder confirmed handover of item.'
              : 'Claimant confirmed receipt of recovered item.'
        }
      });
      await loadRecoveries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update recovery status.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <PortalLayout
      portal="user"
      title="My Recoveries"
      subtitle="Track handover arrangements and confirm recovery completion for approved claims."
    >
      {error && (
        <div className="mb-5">
          <ErrorBanner message={error} onRetry={loadRecoveries} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading your recovery cases..." />
      ) : recoveries.length === 0 ? (
        <EmptyState
          icon={<PackageCheck className="h-6 w-6" />}
          title="No recovery cases yet"
          description="Once an ownership claim is verified and approved by an administrator, handover coordination and recovery tracking appear here."
          action={
            <Link to="/app/verification" className={buttonClasses('primary', 'md')}>
              Go to Verification Center
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          {recoveries.map((rec) => {
            const currentIdx = stepIndex(rec.status);
            return (
              <Card key={rec.id} className="p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
                      {rec.item_summary?.image_url && (
                        <img
                          src={rec.item_summary.image_url}
                          alt={rec.item_summary.item_name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-[#241A3A]">
                          {rec.item_summary?.item_name ?? 'Recovered Item'}
                        </h2>
                        <StatusBadge status={rec.status} />
                      </div>
                      <p className="mt-1 text-xs text-[#64748B]">
                        Case Ref: <code>{rec.id.slice(0, 8).toUpperCase()}</code> · Your role:{' '}
                        <span className="capitalize font-medium text-[#241A3A]">
                          {rec.participant_role ?? 'Participant'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {rec.participant_role === 'finder' && rec.status === 'arranged' && (
                      <Button
                        size="sm"
                        loading={busyId === rec.id}
                        onClick={() => handleConfirmHandover(rec.id, 'mark_handed_over')}
                      >
                        Confirm Item Handed Over
                      </Button>
                    )}
                    {rec.participant_role === 'claimant' && rec.status === 'handed_over' && (
                      <Button
                        size="sm"
                        loading={busyId === rec.id}
                        onClick={() => handleConfirmHandover(rec.id, 'confirm_received')}
                      >
                        Confirm Item Received
                      </Button>
                    )}
                  </div>
                </div>

                {/* Recovery Stepper Timeline */}
                <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {TIMELINE_STEPS.map((st, idx) => {
                    const reached = idx <= currentIdx && rec.status !== 'cancelled' && rec.status !== 'disputed';
                    return (
                      <div key={st.key} className="flex items-center gap-2.5">
                        <div
                          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                            reached
                              ? 'bg-[#6D3BE8] text-white'
                              : 'border border-[#EAE4FA] bg-[#F7F5FF] text-[#64748B]'
                          }`}
                        >
                          {reached ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                        </div>
                        <span
                          className={`text-xs font-medium ${
                            reached ? 'text-[#241A3A]' : 'text-[#64748B]'
                          }`}
                        >
                          {st.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Handover Information */}
                <div className="mt-5 grid gap-3 rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]/70 p-4 text-xs sm:grid-cols-3">
                  <div className="flex items-start gap-2">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6D3BE8]" />
                    <div>
                      <p className="font-semibold text-[#241A3A]">Handover Location</p>
                      <p className="mt-0.5 text-[#64748B]">
                        {rec.handover_location || 'Awaiting coordinator schedule'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#6D3BE8]" />
                    <div>
                      <p className="font-semibold text-[#241A3A]">Scheduled Time</p>
                      <p className="mt-0.5 text-[#64748B]">
                        {rec.handover_scheduled_at
                          ? new Date(rec.handover_scheduled_at).toLocaleString()
                          : 'To be scheduled'}
                      </p>
                    </div>
                  </div>
                  <div>
                    <p className="font-semibold text-[#241A3A]">Coordination Notes</p>
                    <p className="mt-0.5 text-[#64748B]">
                      {rec.handover_notes || 'Follow verified campus desk instructions.'}
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </PortalLayout>
  );
}
