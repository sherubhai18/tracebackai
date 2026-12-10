import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeftRight, ArrowRight, CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { MatchScorePill, StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState, Modal } from '../../components/ui/Feedback';
import { ScoreBreakdownPanel } from '../../components/domain/ScoreBreakdownPanel';
import type { MatchSummary } from '../../types/domain';

type BandFilter = 'all' | 'high' | 'possible' | 'low';

export function AiMatchesPage() {
  const navigate = useNavigate();
  const [matches, setMatches] = useState<MatchSummary[]>([]);
  const [band, setBand] = useState<BandFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MatchSummary | null>(null);
  const [claimNote, setClaimNote] = useState('');
  const [claiming, setClaiming] = useState(false);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<MatchSummary[]>('/api/v1/matches?page=1&limit=50');
      setMatches(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load candidate matches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useAsyncEffect(loadMatches);

  const filtered = matches.filter((m) => {
    if (band === 'high') return m.score >= 80;
    if (band === 'possible') return m.score >= 60 && m.score < 80;
    if (band === 'low') return m.score < 60;
    return true;
  });

  async function handleStartClaim(match: MatchSummary) {
    setClaiming(true);
    setError(null);
    try {
      const claimRes = await apiRequest<{ id: string }>(`/api/v1/matches/${match.id}/claims`, {
        method: 'POST',
        idempotencyKey: `claim-${match.id}`,
        body: {
          submitted_note: claimNote.trim() || 'Requesting ownership verification for this match.'
        }
      });

      const sessionRes = await apiRequest<{ session_id: string }>(
        `/api/v1/claims/${claimRes.data.id}/verification-sessions`,
        { method: 'POST' }
      );

      setSelected(null);
      navigate(`/app/verification?session=${sessionRes.data.session_id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit ownership claim.');
    } finally {
      setClaiming(false);
    }
  }

  async function handleRecheck(matchId: string) {
    try {
      const res = await apiRequest<MatchSummary>(`/api/v1/matches/${matchId}/recheck`, {
        method: 'POST'
      });
      setSelected(res.data);
      await loadMatches();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to recalculate match.');
    }
  }

  return (
    <PortalLayout
      portal="user"
      title="AI Matches"
      subtitle="Candidate pairs ranked using available attributes, text, location, and time signals. A match score is a lead, never proof of ownership."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap rounded-xl border border-[#EAE4FA] bg-white p-1">
          {[
            { id: 'all', label: `All Matches (${matches.length})` },
            { id: 'high', label: `High Potential (${matches.filter((m) => m.score >= 80).length})` },
            {
              id: 'possible',
              label: `Possible (${matches.filter((m) => m.score >= 60 && m.score < 80).length})`
            },
            { id: 'low', label: `Low Signal (${matches.filter((m) => m.score < 60).length})` }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setBand(tab.id as BandFilter)}
              className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                band === tab.id
                  ? 'bg-[#6D3BE8] text-white'
                  : 'text-[#64748B] hover:text-[#241A3A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <Button size="sm" variant="secondary" onClick={loadMatches}>
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading candidate matches..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No candidate matches in this view"
          description="Matches appear automatically once compatible lost and found reports are submitted and analysed."
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((m) => (
            <Card key={m.id} className="p-5">
              <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
                <div className="grid flex-1 gap-4 sm:grid-cols-11 sm:items-center">
                  {/* Lost summary */}
                  <div className="flex items-center gap-3 sm:col-span-5">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
                      {m.lost_report_summary?.image_url && (
                        <img
                          src={m.lost_report_summary.image_url}
                          alt={m.lost_report_summary.item_name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6D3BE8]">
                        Lost Report
                      </span>
                      <p className="truncate text-sm font-semibold text-[#241A3A]">
                        {m.lost_report_summary?.item_name}
                      </p>
                      <p className="truncate text-xs text-[#64748B]">
                        {m.lost_report_summary?.last_seen_location}
                      </p>
                    </div>
                  </div>

                  <div className="hidden justify-center sm:col-span-1 sm:flex">
                    <ArrowLeftRight className="h-4 w-4 text-[#6D3BE8]" />
                  </div>

                  {/* Found summary */}
                  <div className="flex items-center gap-3 sm:col-span-5">
                    <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#EAE4FA] bg-[#F7F5FF]">
                      {m.found_report_summary?.image_url && (
                        <img
                          src={m.found_report_summary.image_url}
                          alt={m.found_report_summary.item_name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                        Found Report
                      </span>
                      <p className="truncate text-sm font-semibold text-[#241A3A]">
                        {m.found_report_summary?.item_name}
                      </p>
                      <p className="truncate text-xs text-[#64748B]">
                        {m.found_report_summary?.found_location}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-[#EAE4FA] pt-4 lg:border-t-0 lg:pt-0">
                  <div className="flex flex-col items-start lg:items-end gap-1.5">
                    <MatchScorePill score={m.score} />
                    <StatusBadge status={m.status} />
                  </div>
                  <Button onClick={() => setSelected(m)}>
                    View &amp; Claim <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {m.matching_attributes.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EAE4FA] pt-3">
                  {m.matching_attributes.slice(0, 4).map((attr) => (
                    <span
                      key={attr}
                      className="inline-flex items-center gap-1 rounded-lg bg-[#F7F5FF] px-2.5 py-1 text-xs font-medium text-[#241A3A]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      {attr}
                    </span>
                  ))}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Candidate Match Comparison"
        subtitle="Inspect signal breakdown, conflicts, and initiate ownership verification if you lost this item"
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <MatchScorePill score={selected.score} />
              <div className="flex items-center gap-2">
                <StatusBadge status={selected.status} />
                <Button size="sm" variant="secondary" onClick={() => handleRecheck(selected.id)}>
                  <RefreshCw className="h-3.5 w-3.5" /> Recalculate
                </Button>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6D3BE8]">
                  Lost Report
                </p>
                {selected.lost_report_summary?.image_url && (
                  <img
                    src={selected.lost_report_summary.image_url}
                    alt={selected.lost_report_summary.item_name}
                    className="mt-2 h-40 w-full rounded-xl bg-slate-50 object-contain"
                  />
                )}
                <p className="mt-2.5 text-sm font-semibold text-[#241A3A]">
                  {selected.lost_report_summary?.item_name}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Last seen: {selected.lost_report_summary?.last_seen_location}
                </p>
              </Card>

              <Card className="p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Found Report
                </p>
                {selected.found_report_summary?.image_url && (
                  <img
                    src={selected.found_report_summary.image_url}
                    alt={selected.found_report_summary.item_name}
                    className="mt-2 h-40 w-full rounded-xl bg-slate-50 object-contain"
                  />
                )}
                <p className="mt-2.5 text-sm font-semibold text-[#241A3A]">
                  {selected.found_report_summary?.item_name}
                </p>
                <p className="mt-1 text-xs text-[#64748B]">
                  Found at: {selected.found_report_summary?.found_location}
                </p>
              </Card>
            </div>

            <ScoreBreakdownPanel
              breakdown={selected.score_breakdown}
              matchingAttributes={selected.matching_attributes}
              conflictingAttributes={selected.conflicting_attributes}
              explanation={selected.explanation}
            />

            {selected.can_claim ? (
              <div className="rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-4">
                <label htmlFor="claimNote" className="block text-xs font-semibold text-[#241A3A]">
                  Claim Note (Optional)
                </label>
                <textarea
                  id="claimNote"
                  rows={2}
                  value={claimNote}
                  onChange={(e) => setClaimNote(e.target.value)}
                  placeholder="Optional note before starting private ownership verification..."
                  className="mt-1.5 w-full rounded-xl border border-[#EAE4FA] bg-white p-2.5 text-sm focus:border-[#6D3BE8] focus:outline-none"
                />
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1.5 text-xs text-[#64748B]">
                    <ShieldCheck className="h-4 w-4 text-[#6D3BE8]" />
                    Starts private Q&amp;A ownership verification
                  </span>
                  <Button loading={claiming} onClick={() => handleStartClaim(selected)}>
                    Claim Ownership <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ) : selected.existing_claim_id ? (
              <div className="flex items-center justify-between rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-4">
                <div className="text-sm">
                  <p className="font-semibold text-[#241A3A]">Claim already opened</p>
                  <p className="text-xs text-[#64748B]">
                    Current status: {selected.existing_claim_status}
                  </p>
                </div>
                <Button onClick={() => navigate('/app/verification')}>
                  Open Verification Center
                </Button>
              </div>
            ) : (
              <p className="rounded-xl bg-slate-50 p-3 text-xs text-[#64748B]">
                Only the owner of the paired lost-item report may submit an ownership claim on this
                candidate match.
              </p>
            )}
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
