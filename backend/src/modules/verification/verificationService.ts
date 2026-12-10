import type { AiService } from '../../integrations/gemini/client.js';
import type { DataRepository } from '../../repositories/types.js';
import type {
  ExtractedAttributes,
  VerificationSessionRecord
} from '../../types/domain.js';
import { Errors } from '../../utils/errors.js';
import { assertClaimTransition } from '../../utils/stateMachine.js';

export function sanitizeVerificationSessionForClaimant(session: VerificationSessionRecord) {
  return {
    id: session.id,
    claim_id: session.claim_id,
    status: session.status,
    attempt_number: session.attempt_number,
    questions: session.questions.map((q) => ({
      question_id: q.question_id,
      text: q.text
    })),
    answered_question_ids: session.answers.map((a) => a.question_id),
    answers_submitted_count: session.answers.length,
    total_questions: session.questions.length,
    answers: session.answers.map((a) => ({
      question_id: a.question_id,
      answer: a.answer,
      submitted_at: a.submitted_at
    })),
    // Never send raw private clue evaluation secrets or expected answers to claimant!
    user_summary:
      session.status === 'supported'
        ? 'Your answers aligned well with protected ownership evidence. An administrator will confirm recovery approval.'
        : session.status === 'review_required'
          ? 'Your verification responses have been submitted for administrator review.'
          : session.status === 'more_information_required'
            ? 'Additional details are needed. Please review any unanswered questions or contact support.'
            : session.status === 'unsuccessful'
              ? 'Verification could not confirm ownership from the submitted answers.'
              : 'Answer each verification question in your own words.',
    started_at: session.started_at,
    completed_at: session.completed_at
  };
}

export class VerificationService {
  constructor(
    private readonly repo: DataRepository,
    private readonly ai: AiService
  ) {}

  async startSession(
    claimId: string,
    actorUserId: string,
    requestId: string
  ): Promise<VerificationSessionRecord> {
    const claim = await this.repo.getClaimById(claimId);
    if (!claim) throw Errors.notFound('Claim not found.');
    if (claim.claimant_user_id !== actorUserId) {
      throw Errors.notFound('Claim not found.');
    }

    if (['rejected', 'withdrawn', 'completed', 'recovery_in_progress'].includes(claim.status)) {
      throw Errors.invalidTransition(
        `Cannot start verification when claim status is '${claim.status}'.`
      );
    }

    const existingSessions = await this.repo.getVerificationSessionsByClaimId(claimId);
    const active = existingSessions.find((s) => s.status === 'in_progress');
    if (active) {
      return active;
    }

    const settings = await this.repo.getPlatformSettings();
    const maxAttempts = settings.max_verification_attempts ?? 3;
    if (existingSessions.length >= maxAttempts) {
      throw Errors.rateLimited(
        'Maximum verification attempts for this claim have been reached. An administrator must review the case.'
      );
    }

    const match = await this.repo.getMatchById(claim.match_id);
    if (!match) throw Errors.notFound('Associated match not found.');

    const [lostReport, foundReport, privateClues, foundAnalysis] = await Promise.all([
      this.repo.getLostReportById(match.lost_report_id),
      this.repo.getFoundReportById(match.found_report_id),
      this.repo.getPrivateClues(match.lost_report_id),
      this.repo.getLatestAnalysis('found', match.found_report_id)
    ]);

    if (!lostReport || !foundReport) {
      throw Errors.notFound('Reports associated with this claim could not be found.');
    }

    const questions = await this.ai.generateVerificationQuestions({
      lostReport,
      foundReport,
      privateClues: privateClues?.clue_payload ?? null,
      foundAttributes:
        (foundAnalysis?.extracted_attributes as ExtractedAttributes | undefined) ?? null
    });

    const session = await this.repo.createVerificationSession({
      claim_id: claimId,
      questions,
      attempt_number: existingSessions.length + 1
    });

    assertClaimTransition(claim.status, 'verification_pending');
    await this.repo.updateClaim(claim.id, { status: 'verification_pending' });

    await this.repo.createAuditLog({
      actor_user_id: actorUserId,
      action: 'verification_session_started',
      entity_type: 'verification_session',
      entity_id: session.id,
      details: { claim_id: claim.id, attempt_number: session.attempt_number },
      request_id: requestId
    });

    return session;
  }

  async submitAnswer(
    sessionId: string,
    actorUserId: string,
    questionId: string,
    answerText: string
  ): Promise<VerificationSessionRecord> {
    const session = await this.repo.getVerificationSessionById(sessionId);
    if (!session) throw Errors.notFound('Verification session not found.');

    const claim = await this.repo.getClaimById(session.claim_id);
    if (!claim || claim.claimant_user_id !== actorUserId) {
      throw Errors.notFound('Verification session not found.');
    }

    if (!['in_progress', 'more_information_required'].includes(session.status)) {
      throw Errors.invalidTransition(
        `Cannot submit answers when verification status is '${session.status}'.`
      );
    }

    const questionExists = session.questions.some((q) => q.question_id === questionId);
    if (!questionExists) {
      throw Errors.validation('Question ID does not belong to this verification session.', [
        { field: 'question_id', issue: 'Unknown question_id.' }
      ]);
    }

    const filtered = session.answers.filter((a) => a.question_id !== questionId);
    const updatedAnswers = [
      ...filtered,
      {
        question_id: questionId,
        answer: answerText.trim(),
        submitted_at: new Date().toISOString()
      }
    ];

    return this.repo.updateVerificationSession(session.id, {
      status: 'in_progress',
      answers: updatedAnswers
    });
  }

  async completeSession(
    sessionId: string,
    actorUserId: string,
    requestId: string
  ): Promise<{ session: VerificationSessionRecord; claimStatus: string }> {
    const session = await this.repo.getVerificationSessionById(sessionId);
    if (!session) throw Errors.notFound('Verification session not found.');

    const claim = await this.repo.getClaimById(session.claim_id);
    if (!claim || claim.claimant_user_id !== actorUserId) {
      throw Errors.notFound('Verification session not found.');
    }

    if (!['in_progress', 'more_information_required'].includes(session.status)) {
      throw Errors.invalidTransition(
        `Verification session is already in terminal or review state '${session.status}'.`
      );
    }

    if (session.answers.length === 0) {
      throw Errors.validation('Please answer at least one verification question before completing.');
    }

    const match = await this.repo.getMatchById(claim.match_id);
    if (!match) throw Errors.notFound('Associated match not found.');

    const [lostReport, foundReport, privateClues, foundAnalysis] = await Promise.all([
      this.repo.getLostReportById(match.lost_report_id),
      this.repo.getFoundReportById(match.found_report_id),
      this.repo.getPrivateClues(match.lost_report_id),
      this.repo.getLatestAnalysis('found', match.found_report_id)
    ]);

    if (!lostReport || !foundReport) {
      throw Errors.notFound('Reports associated with this verification session are missing.');
    }

    const evaluation = await this.ai.evaluateVerificationResponses({
      lostReport,
      foundReport,
      privateClues: privateClues?.clue_payload ?? null,
      foundAttributes:
        (foundAnalysis?.extracted_attributes as ExtractedAttributes | undefined) ?? null,
      questions: session.questions,
      answers: session.answers
    });

    const nextVerificationStatus = evaluation.outcome_recommendation;
    const nextClaimStatus =
      nextVerificationStatus === 'supported' ? 'verification_supported' : 'review_required';

    const updatedSession = await this.repo.updateVerificationSession(session.id, {
      status: nextVerificationStatus,
      evaluation,
      completed_at: new Date().toISOString()
    });

    assertClaimTransition(claim.status, nextClaimStatus);
    await this.repo.updateClaim(claim.id, { status: nextClaimStatus });

    await this.repo.createNotification({
      user_id: actorUserId,
      type: 'verification_update',
      title:
        nextVerificationStatus === 'supported'
          ? 'Verification Supported — Awaiting Admin Approval'
          : 'Verification Submitted for Admin Review',
      body:
        nextVerificationStatus === 'supported'
          ? 'Your verification responses aligned with protected evidence. An administrator will finalize approval for recovery.'
          : 'Your verification responses require manual review by an administrator before handover can proceed.',
      related_entity_type: 'claim',
      related_entity_id: claim.id
    });

    await this.repo.createAuditLog({
      actor_user_id: actorUserId,
      action: 'verification_session_completed',
      entity_type: 'verification_session',
      entity_id: session.id,
      details: {
        claim_id: claim.id,
        outcome: nextVerificationStatus,
        confidence_band: evaluation.confidence_band
      },
      request_id: requestId
    });

    return { session: updatedSession, claimStatus: nextClaimStatus };
  }
}
