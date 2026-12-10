import { useCallback, useState } from 'react';
import { ArrowRight, Lock, ShieldCheck } from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState, Modal } from '../../components/ui/Feedback';

interface VerificationQueueItem {
  id: string;
  claim_id: string;
  claim_status: string | null;
  status: string;
  attempt_number: number;
  answered_count: number;
  total_questions: number;
  item_name: string;
  image_url: string | null;
  claimant_name: string;
  match_score: number | null;
  ai_assessment: {
    recommendation?: string;
    confidence_band?: string;
    consistency_summary?: string;
    conflicts_detected?: string[];
  } | null;
}

interface VerificationDetail {
  id: string;
  claim_id: string;
  claim_status: string;
  status: string;
  claimant_name: string;
  match_score: number | null;
  questions: Array<{ question_id: string; text: string; clue_area: string }>;
  answers: Array<{ question_id: string; answer: string; submitted_at: string }>;
  evaluation: {
    outcome_recommendation?: string;
    confidence_band?: string;
    consistency_summary?: string;
    conflicts_detected?: string[];
    question_assessments?: Array<{ question_id: string; consistent: string; note: string }>;
  };
  protected_clue_summary: {
    has_distinctive_marks: boolean;
    clue_payload: Record<string, unknown>;
  } | null;
}

export function AdminVerificationsPage() {
  const [sessions, setSessions] = useState<VerificationQueueItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<VerificationDetail | null>(null);
  const [reason, setReason] = useState('');
  const [handoverLocation, setHandoverLocation] = useState('Campus Lost & Found Desk');
  const [deciding, setDeciding] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `&status=${statusFilter}` : '';
      const res = await apiRequest<VerificationQueueItem[]>(
        `/api/v1/admin/verifications?page=1&limit=50${qs}`
      );
      setSessions(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification queue.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useAsyncEffect(loadSessions);

  async function openReview(sessionId: string) {
    setError(null);
    try {
      const res = await apiRequest<VerificationDetail>(`/api/v1/admin/verifications/${sessionId}`);
      setDetail(res.data);
      setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open verification details.');
    }
  }

  async function submitDecision(
    decision: 'approve_for_recovery' | 'request_more_information' | 'reject_claim'
  ) {
    if (!detail) return;
    const finalReason =
      reason.trim() ||
      (decision === 'approve_for_recovery'
        ? 'Ownership evidence verified and approved for recovery.'
        : decision === 'request_more_information'
          ? 'Please provide clearer distinguishing details.'
          : 'Verification responses did not align with protected item evidence.');

    setDeciding(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/claims/${detail.claim_id}/decision`, {
        method: 'POST',
        body: {
          decision,
          reason: finalReason,
          handover_location: decision === 'approve_for_recovery' ? handoverLocation.trim() : undefined
        }
      });
      setDetail(null);
      await loadSessions();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record claim decision.');
    } finally {
      setDeciding(false);
    }
  }

  return (
    <PortalLayout
      portal="admin"
      title="Verification Sessions"
      subtitle="Review claimant responses, AI consistency assessments, and decide recovery approvals."
    >
      <div className="mb-5 inline-flex flex-wrap rounded-xl border border-[#EAE4FA] bg-white p-1">
        {[
          { id: '', label: 'All Sessions' },
          { id: 'review_required', label: 'Review Required' },
          { id: 'supported', label: 'AI Supported' },
          { id: 'in_progress', label: 'In Progress' },
          { id: 'unsuccessful', label: 'Unsuccessful' }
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
          <ErrorBanner message={error} onRetry={loadSessions} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading verification sessions..." />
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title="No verification sessions found"
          description="Verification sessions appear here once claimants submit ownership answers."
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
                  <th scope="col" className="px-4 py-3.5">AI Assessment</th>
                  <th scope="col" className="px-4 py-3.5">Progress</th>
                  <th scope="col" className="px-4 py-3.5">Status</th>
                  <th scope="col" className="px-4 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE4FA]">
                {sessions.map((s) => {
                  const pct =
                    s.total_questions > 0
                      ? Math.round((s.answered_count / s.total_questions) * 100)
                      : 0;
                  return (
                    <tr key={s.id} className="hover:bg-[#F7F5FF]/35">
                      <td className="px-4 py-3.5 font-mono text-xs text-[#64748B]">
                        VS-{s.id.slice(0, 6).toUpperCase()}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg border border-[#EAE4FA] bg-[#F7F5FF]">
                            {s.image_url && (
                              <img
                                src={s.image_url}
                                alt={s.item_name}
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <span className="font-semibold text-[#241A3A]">{s.item_name}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#241A3A]">{s.claimant_name}</td>
                      <td className="px-4 py-3.5 text-xs text-[#64748B]">
                        {s.ai_assessment?.confidence_band ? (
                          <span className="font-semibold text-[#6D3BE8] capitalize">
                            {s.ai_assessment.confidence_band} confidence
                          </span>
                        ) : (
                          'Pending completion'
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="w-28 space-y-1">
                          <span className="text-[11px] text-[#64748B]">
                            {s.answered_count}/{s.total_questions} Questions
                          </span>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAE4FA]">
                            <div
                              className="h-full rounded-full bg-[#6D3BE8]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={s.status} />
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button size="sm" onClick={() => openReview(s.id)}>
                          Review <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title="Review Verification Evidence"
        subtitle="Every inspection and decision is recorded in the immutable audit log."
        maxWidth="max-w-3xl"
      >
        {detail && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-4">
              <div>
                <p className="text-xs text-[#64748B]">Claimant: {detail.claimant_name}</p>
                <p className="text-sm font-semibold text-[#241A3A]">
                  {detail.evaluation.consistency_summary || 'Awaiting evaluation summary.'}
                </p>
              </div>
              <StatusBadge status={detail.status} />
            </div>

            {detail.protected_clue_summary && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <Lock className="h-3.5 w-3.5" /> Protected Lost-Report Clues (Admin Review Only)
                </span>
                <pre className="mt-2 text-xs text-amber-950 whitespace-pre-wrap">
                  {JSON.stringify(detail.protected_clue_summary.clue_payload, null, 2)}
                </pre>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
                Questions &amp; Claimant Answers
              </h3>
              {detail.questions.map((q) => {
                const ans = detail.answers.find((a) => a.question_id === q.question_id);
                const assess = detail.evaluation.question_assessments?.find(
                  (qa) => qa.question_id === q.question_id
                );
                return (
                  <Card key={q.question_id} className="p-4">
                    <p className="text-xs font-semibold text-[#6D3BE8]">{q.text}</p>
                    <p className="mt-1.5 text-sm text-[#241A3A]">
                      {ans ? ans.answer : <span className="italic text-[#64748B]">No answer yet</span>}
                    </p>
                    {assess && (
                      <p className="mt-1.5 text-xs text-[#64748B]">
                        Assessment: <strong className="capitalize">{assess.consistent}</strong> —{' '}
                        {assess.note}
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>

            <div className="space-y-3 rounded-xl border border-[#EAE4FA] p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="adminReason" className="block text-xs font-semibold text-[#241A3A]">
                    Decision Reason (Audited)
                  </label>
                  <input
                    id="adminReason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Reason for approval, more info, or rejection..."
                    className="mt-1 h-10 w-full rounded-xl border border-[#EAE4FA] px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="handoverLoc" className="block text-xs font-semibold text-[#241A3A]">
                    Handover Location (if approving)
                  </label>
                  <input
                    id="handoverLoc"
                    value={handoverLocation}
                    onChange={(e) => setHandoverLocation(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-[#EAE4FA] px-3 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  size="sm"
                  variant="danger"
                  loading={deciding}
                  onClick={() => submitDecision('reject_claim')}
                >
                  Reject Claim
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={deciding}
                  onClick={() => submitDecision('request_more_information')}
                >
                  Request More Info
                </Button>
                <Button
                  size="sm"
                  loading={deciding}
                  onClick={() => submitDecision('approve_for_recovery')}
                >
                  Approve for Recovery
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </PortalLayout>
  );
}
