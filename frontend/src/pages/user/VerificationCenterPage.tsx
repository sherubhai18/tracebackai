import { useCallback, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  Lock,
  Send,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { useAsyncEffect } from '../../hooks/useAsyncEffect';
import { PortalLayout } from '../../layouts/PortalLayout';
import { apiRequest } from '../../lib/apiClient';
import { Button, Card, buttonClasses } from '../../components/ui/Primitives';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { EmptyState, ErrorBanner, LoadingState } from '../../components/ui/Feedback';
import type { ClaimSummary, SanitizedVerificationSession } from '../../types/domain';

export function VerificationCenterPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedSessionId = searchParams.get('session');

  const [claims, setClaims] = useState<ClaimSummary[]>([]);
  const [activeSession, setActiveSession] = useState<SanitizedVerificationSession | null>(null);
  const [answerText, setAnswerText] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSession = useCallback(async (sessionId: string) => {
    const res = await apiRequest<SanitizedVerificationSession>(
      `/api/v1/verification/${sessionId}`
    );
    setActiveSession(res.data);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const claimsRes = await apiRequest<ClaimSummary[]>('/api/v1/claims?page=1&limit=20');
      setClaims(claimsRes.data);

      const targetSessionId =
        requestedSessionId || claimsRes.data.find((c) => c.latest_verification)?.latest_verification?.id;

      if (targetSessionId) {
        await loadSession(targetSessionId);
      } else {
        setActiveSession(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load verification sessions.');
    } finally {
      setLoading(false);
    }
  }, [requestedSessionId, loadSession]);

  useAsyncEffect(loadData);

  async function handleStartSessionForClaim(claimId: string) {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ session_id: string }>(
        `/api/v1/claims/${claimId}/verification-sessions`,
        { method: 'POST' }
      );
      setSearchParams({ session: res.data.session_id });
      await loadSession(res.data.session_id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start verification session.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitAnswer(e: FormEvent) {
    e.preventDefault();
    if (!activeSession || !answerText.trim()) return;

    const nextQ = activeSession.questions.find(
      (q) => !activeSession.answered_question_ids.includes(q.question_id)
    );
    if (!nextQ) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{ session: SanitizedVerificationSession }>(
        `/api/v1/verification/${activeSession.id}/answers`,
        {
          method: 'POST',
          body: {
            question_id: nextQ.question_id,
            answer: answerText.trim()
          }
        }
      );
      setAnswerText('');
      setActiveSession((prev) => ({
        ...res.data.session,
        item_context: prev?.item_context ?? null,
        claim_status: prev?.claim_status
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit answer.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCompleteVerification() {
    if (!activeSession) return;
    setCompleting(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/verification/${activeSession.id}/complete`, {
        method: 'POST'
      });
      await loadSession(activeSession.id);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete verification.');
    } finally {
      setCompleting(false);
    }
  }

  const nextUnansweredQuestion = activeSession
    ? activeSession.questions.find(
        (q) => !activeSession.answered_question_ids.includes(q.question_id)
      )
    : null;
  const allQuestionsAnswered =
    Boolean(activeSession) &&
    activeSession!.answers_submitted_count >= activeSession!.total_questions;

  return (
    <PortalLayout
      portal="user"
      title="Verification Center"
      subtitle="Answer private ownership questions one at a time. Uncertain cases are reviewed by an administrator."
    >
      {error && (
        <div className="mb-5">
          <ErrorBanner message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading ownership verification..." />
      ) : claims.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck className="h-6 w-6" />}
          title="No active ownership claims"
          description="When you open a claim on a candidate match from AI Matches, your private verification questions will appear here."
          action={
            <Link to="/app/matches" className={buttonClasses('primary', 'md')}>
              Review AI Matches
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {/* Claim selector strip if multiple claims */}
          {claims.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {claims.map((c) => {
                const isSelected = activeSession?.claim_id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      if (c.latest_verification) {
                        setSearchParams({ session: c.latest_verification.id });
                      } else {
                        void handleStartSessionForClaim(c.id);
                      }
                    }}
                    className={`rounded-xl border px-3.5 py-2 text-xs font-medium cursor-pointer ${
                      isSelected
                        ? 'border-[#6D3BE8] bg-[#F7F5FF] text-[#6D3BE8]'
                        : 'border-[#EAE4FA] bg-white text-[#241A3A] hover:bg-[#F7F5FF]/50'
                    }`}
                  >
                    {c.item_summary?.item_name ?? 'Claim'} · {c.status.replace(/_/g, ' ')}
                  </button>
                );
              })}
            </div>
          )}

          {!activeSession ? (
            <Card className="p-6 text-center">
              <h2 className="text-base font-semibold text-[#241A3A]">
                Ready to verify ownership
              </h2>
              <p className="mt-1 text-sm text-[#64748B]">
                Start your private verification session for{' '}
                <strong>{claims[0]?.item_summary?.item_name ?? 'your claimed item'}</strong>.
              </p>
              <Button
                className="mt-4"
                loading={submitting}
                onClick={() => handleStartSessionForClaim(claims[0]!.id)}
              >
                Start Verification Questions
              </Button>
            </Card>
          ) : (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Left Panel: Item Context & Stepper */}
              <div className="space-y-5 lg:col-span-4">
                <Card className="p-5">
                  {activeSession.item_context?.image_url && (
                    <img
                      src={activeSession.item_context.image_url}
                      alt={activeSession.item_context.item_name}
                      className="h-44 w-full rounded-xl border border-[#EAE4FA] bg-slate-50 object-contain"
                    />
                  )}
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#241A3A]">
                      {activeSession.item_context?.item_name ?? 'Claimed Item'}
                    </h2>
                    <StatusBadge status={activeSession.status} />
                  </div>
                  {activeSession.item_context && (
                    <div className="mt-2 space-y-1 text-xs text-[#64748B]">
                      {activeSession.item_context.match_score !== null && (
                        <p>
                          Match Score:{' '}
                          <strong className="text-[#241A3A]">
                            {Math.round(activeSession.item_context.match_score)}%
                          </strong>
                        </p>
                      )}
                      {activeSession.item_context.found_location && (
                        <p>Found at: {activeSession.item_context.found_location}</p>
                      )}
                    </div>
                  )}

                  <div className="mt-4 rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-3 text-xs text-[#64748B]">
                    <span className="flex items-center gap-1.5 font-semibold text-[#6D3BE8]">
                      <Lock className="h-3.5 w-3.5" /> Private Verification Notice
                    </span>
                    <p className="mt-1">
                      Expected clues are never exposed. Responses are evaluated securely and may
                      require administrator review before recovery approval.
                    </p>
                  </div>
                </Card>

                <Card className="p-5">
                  <h3 className="text-sm font-semibold text-[#241A3A]">Verification Progress</h3>
                  <div className="mt-4 space-y-3">
                    {activeSession.questions.map((q, idx) => {
                      const answered = activeSession.answered_question_ids.includes(q.question_id);
                      const isCurrent =
                        !answered && nextUnansweredQuestion?.question_id === q.question_id;
                      return (
                        <div key={q.question_id} className="flex items-center gap-3">
                          <div
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                              answered
                                ? 'bg-emerald-100 text-emerald-700'
                                : isCurrent
                                  ? 'bg-[#6D3BE8] text-white'
                                  : 'bg-[#F7F5FF] text-[#64748B]'
                            }`}
                          >
                            {answered ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-[#241A3A]">
                              Question {idx + 1}
                            </p>
                            <p className="text-[11px] text-[#64748B]">
                              {answered ? 'Answered' : isCurrent ? 'In Progress' : 'Pending'}
                            </p>
                          </div>
                        </div>
                      );
                    })}

                    <div className="flex items-center gap-3 pt-1">
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          activeSession.status !== 'in_progress'
                            ? 'bg-[#6D3BE8] text-white'
                            : 'bg-[#F7F5FF] text-[#64748B]'
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[#241A3A]">
                          Evaluation &amp; Admin Review
                        </p>
                        <p className="text-[11px] text-[#64748B] capitalize">
                          {activeSession.status.replace(/_/g, ' ')}
                        </p>
                      </div>
                    </div>
                  </div>
                </Card>
              </div>

              {/* Right Panel: Focused One-Question-At-A-Time Chat UI */}
              <Card className="flex flex-col justify-between p-6 lg:col-span-8">
                <div>
                  <div className="flex items-center justify-between border-b border-[#EAE4FA] pb-4">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F7F5FF] text-[#6D3BE8]">
                        <Sparkles className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <h2 className="text-sm font-semibold text-[#241A3A]">
                          Ownership Verification Agent
                        </h2>
                        <p className="text-xs text-[#64748B]">
                          Attempt #{activeSession.attempt_number} ·{' '}
                          {activeSession.answers_submitted_count} of {activeSession.total_questions}{' '}
                          answered
                        </p>
                      </div>
                    </div>
                    {activeSession.claim_status && (
                      <StatusBadge status={activeSession.claim_status} />
                    )}
                  </div>

                  {/* Conversation Transcript */}
                  <div className="mt-5 space-y-4">
                    {activeSession.questions.map((q) => {
                      const ans = activeSession.answers.find(
                        (a) => a.question_id === q.question_id
                      );
                      const isNext = nextUnansweredQuestion?.question_id === q.question_id;
                      if (!ans && !isNext) return null;

                      return (
                        <div key={q.question_id} className="space-y-3">
                          <div className="max-w-xl rounded-2xl rounded-tl-sm border border-[#EAE4FA] bg-[#F7F5FF] px-4 py-3 text-sm text-[#241A3A]">
                            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6D3BE8]">
                              Verification Question
                            </p>
                            <p className="mt-1 leading-relaxed">{q.text}</p>
                          </div>

                          {ans && (
                            <div className="ml-auto max-w-xl rounded-2xl rounded-tr-sm bg-[#6D3BE8] px-4 py-3 text-sm text-white">
                              <p>{ans.answer}</p>
                              <p className="mt-1 text-[10px] text-white/75">
                                Submitted {new Date(ans.submitted_at).toLocaleTimeString()}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {activeSession.status !== 'in_progress' && (
                      <div className="rounded-xl border border-[#EAE4FA] bg-[#F7F5FF] p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wide text-[#6D3BE8]">
                            Verification Outcome
                          </span>
                          <StatusBadge status={activeSession.status} />
                        </div>
                        <p className="mt-2 text-sm text-[#241A3A]">{activeSession.user_summary}</p>
                        {activeSession.review_reason && (
                          <p className="mt-2 text-xs text-[#475569]">
                            Administrator Note: {activeSession.review_reason}
                          </p>
                        )}
                        {activeSession.claim_status === 'recovery_in_progress' && (
                          <div className="mt-3">
                            <Link to="/app/recoveries" className={buttonClasses('primary', 'sm')}>
                              Track Recovery Handover →
                            </Link>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Input or Submit for Evaluation */}
                <div className="mt-6 border-t border-[#EAE4FA] pt-4">
                  {activeSession.status === 'in_progress' ||
                  activeSession.status === 'more_information_required' ? (
                    allQuestionsAnswered ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F7F5FF] p-4">
                        <p className="text-sm text-[#241A3A]">
                          All questions answered. Submit your responses for verification evaluation
                          and review.
                        </p>
                        <Button loading={completing} onClick={handleCompleteVerification}>
                          Submit for Verification Review
                        </Button>
                      </div>
                    ) : (
                      <form onSubmit={handleSubmitAnswer} className="flex gap-3">
                        <input
                          type="text"
                          aria-label="Ownership verification answer"
                          required
                          minLength={2}
                          value={answerText}
                          onChange={(e) => setAnswerText(e.target.value)}
                          placeholder="Type your answer clearly and concisely..."
                          className="h-11 flex-1 rounded-xl border border-[#EAE4FA] px-4 text-sm text-[#241A3A] focus:border-[#6D3BE8] focus:outline-none"
                        />
                        <Button type="submit" loading={submitting}>
                          <Send className="h-4 w-4" /> Send
                        </Button>
                      </form>
                    )
                  ) : null}
                </div>
              </Card>
            </div>
          )}
        </div>
      )}
    </PortalLayout>
  );
}
