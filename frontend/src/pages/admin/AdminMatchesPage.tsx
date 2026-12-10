import { useCallback, useState } from 'react';
import { ArrowLeftRight, ArrowRight } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { MatchScorePill, StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState, Modal } from '../../components/ui/Feedback';
import { ScoreBreakdownPanel } from '../../components/domain/ScoreBreakdownPanel';
import type { MatchSummary } from '../../types/domain';

type AdminMatchTab = 'all' | 'high' | 'possible' | 'rejected';

export function AdminMatchesPage() {
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [tab, setTab] = useState<AdminMatchTab>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MatchSummary | null>(null);
  const [reason, setReason] = useState('');
  const [deciding, setDeciding] = useState(false);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<MatchSummary[]>('/api/v1/admin/matches?page=1&limit=50');
      setMatches(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load candidate matches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncEffect(loadMatches);

  const filtered = matches.filter((m) => {
    if (tab === 'high') return m.score >= 80 && m.status !== 'rejected';
    if (tab === 'possible') return m.score < 80 && m.status !== 'rejected';
    if (tab === 'rejected') return m.status === 'rejected';
    return true;
  });

  async function handleDecision(
    decision: 'accept_for_claim' | 'reject_candidate' | 'flag_for_review'
  ) {
    if (!selected) return;
    const trimmedReason =
      reason.trim() ||
      (decision === 'accept_for_claim'
        ? 'Candidate attributes align sufficiently for claim workflow.'
        : decision === 'flag_for_review'
          ? 'Flagged for secondary manual inspection.'
          : 'Candidate reports conflict on key attributes.');

    setDeciding(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/matches/${selected.id}/decision`, {
        method: 'POST',
        body: { decision, reason: trimmedReason }
      });
      setSelected(null);
      setReason('');
      await loadMatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record match decision.');
    } finally {
      setDeciding(false);
    }
  }

  return (
    <PortalLayout
      portal="admin"
      title="AI Matches"
      subtitle="Inspect candidate pairs, conflicting signals, and decide whether pairs proceed to claim verification."
    >
      <div className="mb-5 inline-flex flex-wrap rounded-xl border border-[#EAE4FA] bg-white p-1">
        {[
          { id: 'all', label: `All Matches (${matches.length})` },
          {
            id: 'high',
            label: `High Match (${matches.filter((m) => m.score >= 80 && m.status !== 'rejected').length})`
          },
          {
            id: 'possible',
            label: `Possible (${matches.filter((m) => m.score < 80 && m.status !== 'rejected').length})`
          },
          {
            id: 'rejected',
            label: `Rejected (${matches.filter((m) => m.status === 'rejected').length})`
          }
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as AdminMatchTab)}
            className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium cursor-pointer ${
              tab === t.id ? 'bg-[#6D3BE8] text-white' : 'text-[#64748B] hover:text-[#241A3A]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onRetry={loadMatches} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading candidate pairs..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matches in this filter"
          description="Candidate matches appear automatically when lost and found reports share compatible signals."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((m) => (
            <Card key={m.id} className="p-4 sm:p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-3">
                    <div className="h-14 w-14 overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
                      {m.lost_report_summary?.image_url && (
                        <img
                          src={m.lost_report_summary.image_url}
                          alt={m.lost_report_summary.item_name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-[#6D3BE8]">
                        Lost: {m.lost_report_summary?.item_name}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {m.lost_report_summary?.last_seen_location}
                      </p>
                    </div>
                  </div>

                  <ArrowLeftRight className="h-4 w-4 text-[#6D3BE8]" />

                  <div className="flex items-center gap-3">
                    <div className="h-14 w-14 overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
                      {m.found_report_summary?.image_url && (
                        <img
                          src={m.found_report_summary.image_url}
                          alt={m.found_report_summary.item_name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-emerald-700">
                        Found: {m.found_report_summary?.item_name}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {m.found_report_summary?.found_location}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <MatchScorePill score={m.score} />
                  <StatusBadge status={m.status} />
                  <Button
                    size="sm"
                    onClick={() => {
                      setSelected(m);
                      setReason('');
                    }}
                  >
                    Review <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Admin Match Review"
        subtitle="Acceptance allows the pair to proceed in the claim workflow; it does not prove ownership."
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-5">
            <ScoreBreakdownPanel
              breakdown={selected.score_breakdown}
              matchingAttributes={selected.matching_attributes}
              conflictingAttributes={selected.conflicting_attributes}
              explanation={selected.explanation}
            />

            <div className="rounded-xl border border-[#EAE4FA] p-4 space-y-3">
              <label htmlFor="matchReason" className="block text-xs font-semibold text-[#241A3A]">
                Decision Note (Audited)
              </label>
              <input
                id="matchReason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for accepting, flagging, or rejecting this candidate pair..."
                className="h-10 w-full rounded-xl border border-[#EAE4FA] px-3 text-sm"
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  variant="danger"
                  size="sm"
                  loading={deciding}
                  onClick={() => handleDecision('reject_candidate')}
                >
                  Reject Candidate
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={deciding}
                  onClick={() => handleDecision('flag_for_review')}
                >
                  Flag for Review
                </Button>
                <Button
                  size="sm"
                  loading={deciding}
                  onClick={() => handleDecision('accept_for_claim')}
                >
                  Accept for Claim Workflow
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
